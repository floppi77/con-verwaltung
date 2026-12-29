import { trashErase, trashList, trashRestore } from './papierkorb';
import type { Env } from './env';
import { TURBO_SQL, turboLeft } from './turbo';
import { withModules } from './modules';
import { CLOSED_VIEW_MSG, authViewer, boardClosed, needMessages, viewerOk, requireOrga, guardPlanning } from './con';
import { loadRegSettings } from './module/anmeldung/registration';
import { inviteOnly, stateOf, windowOf } from './module/anmeldung/signup';
import { whenText, zonedMs } from './tz';
import { MODULE_OFF_MSG, modulesOf, routeModule } from './modulkatalog';
import { modulesGet, modulesSave } from './modulverwaltung';
import { ApiError } from './http';
import { expenseCreate, expenseChange, expenseList, receiptDownload, receiptsRemove } from './module/ausgaben/ausgaben';
import { myInvoicePdf, rechnungCancel, rechnungCheck, rechnungCreate, rechnungOverview, rechnungMarge, rechnungNotice, rechnungPdf, rechnungPreview, rechnungSample, rechnungSaveCfg, rechnungSaveIssuer, rechnungSend } from './module/rechnung/rechnung';
import { langOf } from './i18n/i18n';
import { ARCHIVED_MSG, loadCon, orgaOf, type ConRow } from './con';
import { board } from './module/pinnwand/board';
import { changePin, identify, logoutPerson, me, orgaPeople, orgaSetPin, updateMe, peopleList, orgaCreatePerson, resolveName } from './module/pinnwand/people';
import { decideReport, report, reports, rulesGet, rulesSave } from './module/pinnwand/meldungen';
import { staffPush } from './module/pinnwand/push-orga';
import { addPlayer, createTable, drawGroups, editTable, explain, join, joinWaitlist, leave, leaveWaitlist, removeSeat, setStatus, updateComment } from './module/pinnwand/tables';
import { createKitchenLink, kitchenLinks, kitchenView, lockKitchenLink, showKitchenLink } from './module/essen/kuechenlink';
import { createOrgaKey, deleteOrgaKey, listOrgaKeys, orgaLogin, saveRooms, printContact, saveSettings, saveSpots, showOrgaKey } from './orga';
import { dmInbox, dmRead, sendDm } from './module/pinnwand/dm';
import { chatUnread, getChat, postChat } from './module/chat/chat';
import { subscribe, testPush, unsubscribe } from './module/pinnwand/push';
import { getNotifyPrefs, setNotifyPrefs } from './module/pinnwand/benachrichtigungen';
import { endSeek, inviteSeekers, invitedTo, saveSeek } from './module/spielpartner/runde';
import { historyList, historyRestore } from './module/protokoll/protokoll';
import { deletePlan, getSketch, planImage, savePositions, saveSketch, uploadPlan } from './module/pinnwand/raumplan';
import { confirmReset, requestReset, setEmail } from './mail';
import { libraryDelete, libraryList, libraryReset, librarySave } from './module/rezepte/recipes';
import { cookingAddEntry, cookingDeleteEntry, cookingDeleteRecipe, cookingOverview, cookingSaveRecipe, cookingTeamPeople } from './module/selbstversorger/cooking';
import { answerMeal, deleteMealPoll, listMeals, mealReport, myMeals, saveMealPoll, signupPollsOverview } from './module/essen/meals';
import { inviteGuests, inviteManual, inviteOptout, invitePreview, inviteOverview, invitePrefill, inviteQueue, inviteResend, inviteSendNow } from './module/einladungen/invites';
import { assignRoom, checkIn, kitchen, linkBoard, regCsv, regDelete, regList, regRecalc, regUpdate, roomApply, roomProposal, capacityPreview, waitMove, personFacts, personHelper, changeAllergy, deleteAllergy, personMeal, setKitchenCount } from './module/anmeldung/regadmin';
import { purgeAuto, purgeBoard, purgeMessages, purgeOverview, purgeRegistrations, purgeSensitive, qrCode } from './purge';
import { dataReportPreview, dataReportSend } from './module/anmeldung/auskunft';
import { mailingCreate, mailingOverview, mailingPreview, mailingSendNow, mailingTest, decide, regMail } from './module/rundmail/rundmail';
import { quickPicksGet, quickPicksSave } from './module/pinnwand/quickpicks';
import { pageTextPreview, templateDelete, templateSave, templatesOverview } from './textvars';
import { checkCon } from './pruefung';
import { overview } from './ueberblick';
import { askFromRegistration } from './module/anmeldung/selbstauskunft';
import { saveTemplate } from './vorlagen';
import { conStats } from './kennzahlen';
import { accessReset, accessSend, accessSendAll, accountForgot, accountLink, accountLinkAgain, accountLogin, accountSession, accountSetup, accountSetupCheck } from './module/konten/accounts';
import { boardAccess, cancelRegistration, deleteRegistration, myRegistration, resendLink, signup, signupForm, usernameCheck, updateRegistration } from './module/anmeldung/signup';
import { bookingPreview, bookingSave } from './module/anmeldung/buchung';
import { bankBook, bankKeys } from './module/anmeldung/kontoabgleich';
import { deleteLodgingType, getRegAdmin, renameLodging, saveLodgingType, saveRegSettings } from './module/anmeldung/registration';
import { addItem, deleteItem, inbox, listMarket, markRead, sendMessage, updateItem } from './module/flohmarkt/market';
import { addMessage, deleteMessage, ics, orgaDelete, orgaRemovePin, orgaRename, seen } from './module/pinnwand/extras';
import { calendarStatus, deleteCalendarKey, deleteProgramme, myPlan, newCalendarKey, saveProgramme } from './module/pinnwand/programm';
import { stats } from './module/statistik/statistik';
import { addBroughtGame, myGameInterest, setGameInterest, addWish, deleteWish, setFavorite, broughtGames, deleteBroughtGame, updateBroughtGame } from './module/spiele/spiele';
import { saveMeals } from './module/essen/essensplan';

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
  'POST orga/keys/show': showOrgaKey,
  'GET orga/kueche/links': kitchenLinks,
  'POST orga/kueche/links': createKitchenLink,
  'POST orga/kueche/links/show': showKitchenLink,
  'POST orga/kueche/links/delete': lockKitchenLink,
  'POST orga/rooms': saveRooms,
  'POST orga/tische': saveSpots,
  'POST orga/raumplan/bild': uploadPlan,
  'POST orga/raumplan/loeschen': deletePlan,
  'POST orga/raumplan/plaetze': savePositions,
  'POST orga/raumplan/skizze': saveSketch,
  'GET orga/raumplan/skizze': getSketch,
  'POST orga/settings': saveSettings,
  'GET orga/aushang': printContact,
  'GET orga/kennzahlen': conStats,
  'POST orga/kennzahlen': conStats,
  /** Admin: Einstellungen dieser Con als Vorlage sichern (Liste und Löschen unter /api/admin/vorlagen) */
  'POST orga/vorlage': async (req, env, con) => { if (!(await orgaOf(req, env, con)).admin) throw new ApiError(403, 'Nur für Admins.'); return saveTemplate(req, env, con.slug); },
  'POST orga/aushang': printContact,
  'GET orga/people': orgaPeople,
  'POST seen': seen,
  'GET stats': stats,
  'GET games': broughtGames,
  'POST games': addBroughtGame,
  'GET games/interest': myGameInterest,
  'POST games/interest': setGameInterest,
  'POST games/wish': addWish,
  'POST games/wish/delete': deleteWish,
  'POST games/favorit': setFavorite,
  'POST orga/messages': addMessage,
  'POST orga/messages/delete': deleteMessage,
  'POST orga/programm': saveProgramme,
  'POST orga/programm/delete': deleteProgramme,
  'GET plan': myPlan,
  'GET plan/kalender': calendarStatus,
  'POST plan/kalender': newCalendarKey,
  'POST plan/kalender/aus': deleteCalendarKey,
  'POST orga/meals': saveMeals,
  'GET market': listMarket,
  'POST market': addItem,
  'GET market/inbox': inbox,
  'POST market/read': markRead,
  'POST dm': sendDm,
  'GET dm/inbox': dmInbox,
  'POST dm/read': dmRead,
  'GET chat/unread': chatUnread,
  'POST push/subscribe': subscribe,
  'POST push/unsubscribe': unsubscribe,
  'POST push/test': testPush,
  'GET push/einstellungen': getNotifyPrefs,
  'POST push/einstellungen': setNotifyPrefs,
  'POST runde': saveSeek,
  'POST runde/ende': endSeek,
  'POST runde/einladen': inviteSeekers,
  'GET runde/einladungen': invitedTo,
  'GET orga/historie': historyList,
  'POST orga/historie/wiederherstellen': historyRestore,
  'POST me/email': setEmail,
  'POST pin-reset/request': requestReset,
  'POST pin-reset/confirm': confirmReset,
  'GET meals': listMeals,
  'GET meals/mine': myMeals,
  'POST orga/mealpolls': saveMealPoll,
  'GET orga/anmeldung': getRegAdmin,
  'GET orga/anmeldung/liste': regList,
  'GET orga/kueche': kitchen,
  'GET orga/essensfragen': signupPollsOverview,
  'GET orga/kochen': cookingOverview,
  'GET orga/kochen/team-personen': cookingTeamPeople,
  'GET orga/rezeptsammlung': libraryList,
  'POST orga/rezeptsammlung/speichern': librarySave,
  'POST orga/rezeptsammlung/loeschen': libraryDelete,
  'POST orga/rezeptsammlung/zuruecksetzen': libraryReset,
  'POST orga/kochen/eintrag': cookingAddEntry,
  'POST orga/kochen/eintrag-loeschen': cookingDeleteEntry,
  'POST orga/kochen/rezept': cookingSaveRecipe,
  'POST orga/kochen/rezept-loeschen': cookingDeleteRecipe,
  'POST orga/kueche/allergie': changeAllergy,
  'POST orga/kueche/allergie-loeschen': deleteAllergy,
  'POST orga/kueche/zaehlung': setKitchenCount,
  'POST orga/qr': qrCode,
  'GET orga/datenschutz': purgeOverview,
  'POST orga/datenschutz/anmeldungen': purgeRegistrations,
  'POST orga/datenschutz/pinnwand': purgeBoard,
  'POST orga/datenschutz/sensibel': purgeSensitive,
  'POST orga/datenschutz/nachrichten': purgeMessages,
  'POST orga/datenschutz/automatik': purgeAuto,
  'GET orga/pruefung': checkCon,
  'GET orga/ueberblick': overview,
  'GET regeln': rulesGet,
  'POST melden': report,
  'GET orga/meldungen': reports,
  'POST orga/meldungen': decideReport,
  'POST orga/push': staffPush,
  'POST orga/regeln': rulesSave,
  'POST orga/pruefung': checkCon,
  'GET orga/rundmail': mailingOverview,
  'POST orga/rundmail': mailingCreate,
  'POST orga/anmeldung/entscheiden': decide,
  'GET orga/anmeldung/zimmer-vorschlag': roomProposal,
  'POST orga/anmeldung/zimmer-zuweisen': roomApply,
  'POST orga/anmeldung/plaetze-vorschau': capacityPreview,
  'POST orga/anmeldung/nachrechnen': regRecalc,
  'POST orga/anmeldung/warteliste': waitMove,
  'GET orga/anmeldung/kontoabgleich': bankKeys,
  'GET orga/schnellauswahl': quickPicksGet,
  'POST orga/schnellauswahl': quickPicksSave,
  'POST orga/rundmail/probe': mailingTest,
  'POST orga/rundmail/vorschau': mailingPreview,
  'POST orga/rundmail/senden': mailingSendNow,
  'GET orga/textbausteine': templatesOverview,
  'POST orga/textbausteine': templateSave,
  'POST orga/textbausteine/loeschen': templateDelete,
  'GET orga/einladungen': inviteOverview,
  'GET orga/einladungen/empfaenger': inviteGuests,
  'POST orga/einladungen': inviteQueue,
  'POST orga/einladungen/senden': inviteSendNow,
  'POST orga/einladungen/manuell': inviteManual,
  'POST orga/einladungen/vorschau': invitePreview,
  'GET einladung': invitePrefill,
  'POST einladung/abmelden': inviteOptout,
  'POST einladung/link': inviteResend,
  'GET orga/anmeldung/csv': regCsv,
  'GET anmeldung': signupForm,
  'POST anmeldung': signup,
  'GET anmeldung/meine': myRegistration,
  'POST anmeldung/meine': updateRegistration,
  'POST anmeldung/meine/storno': cancelRegistration,
  'POST anmeldung/meine/loeschen': deleteRegistration,
  'POST anmeldung/meine/auskunft': askFromRegistration,
  'POST anmeldung/link': resendLink,
  'GET anmeldung/benutzername': usernameCheck,
  'POST anmeldung/pinnwand': boardAccess,
  'GET people': peopleList,
  'POST name': resolveName,
  'POST orga/people/create': orgaCreatePerson,
  'POST konto/login': accountLogin,
  'POST konto/sitzung': accountSession,
  'POST konto/einrichten': accountSetup,
  'POST konto/einrichten/pruefen': accountSetupCheck,
  'POST konto/link': accountLink,
  'POST konto/link/neu': accountLinkAgain,
  'POST konto/vergessen': accountForgot,
  'POST orga/anmeldung/zugang-alle': accessSendAll,
  'POST orga/anmeldung/einstellungen': saveRegSettings,
  'POST orga/anmeldung/texte-vorschau': pageTextPreview,
  'POST orga/anmeldung/zimmerarten': saveLodgingType,
  'GET orga/ausgaben': expenseList,
  'POST orga/ausgaben': expenseCreate,
  'POST orga/ausgaben/bezahlen': (req, env, con) => expenseChange(req, env, con, 'pay'),
  'POST orga/ausgaben/stornieren': (req, env, con) => expenseChange(req, env, con, 'cancel'),
  'GET orga/ausgaben/beleg': receiptDownload,
  'POST orga/ausgaben/belege-entfernen': receiptsRemove,
  'GET orga/rechnungen': rechnungOverview,
  'GET orga/rechnungen/marge': rechnungMarge,
  'POST orga/rechnungen/aussteller': rechnungSaveIssuer,
  'POST orga/rechnungen/einstellungen': rechnungSaveCfg,
  'POST orga/rechnungen/vorschau': rechnungPreview,
  'POST orga/rechnungen/beispiel': rechnungSample,
  'POST orga/rechnungen/hinweis': rechnungNotice,
  'POST orga/rechnungen/pruefen': rechnungCheck,
  'POST orga/rechnungen/erstellen': rechnungCreate,
  'GET orga/module': modulesGet,
  'POST orga/module': modulesSave,
};
const tableActions: Record<string, HId> = {
  edit: editTable, status: setStatus, join, leave, wait: joinWaitlist, unwait: leaveWaitlist,
  comment: updateComment, add: addPlayer, remove: removeSeat, groups: drawGroups, explain,
};

/** POSTs, nach denen sich die Pinnwand nicht ändert (kein Live-Signal nötig). */
const QUIET = new Set(['melden', 'orga/push', 'orga/regeln', 'identify', 'name', 'me', 'me/pin', 'me/logout', 'seen', 'market/read', 'dm/read', 'push/subscribe', 'push/unsubscribe', 'push/test', 'push/einstellungen', 'me/email', 'pin-reset/request', 'pin-reset/confirm', 'orga/login', 'orga/keys', 'orga/keys/delete', 'orga/keys/show', 'orga/qr', 'konto/login', 'konto/sitzung', 'konto/einrichten', 'konto/einrichten/pruefen', 'konto/link', 'konto/link/neu', 'konto/vergessen']);

/** Alles unter /api/c/<kürzel>/… */
/** Feste Adressen einer Con (für den Test der Demo-Sperrliste). */
export const conRouteKeys = () => Object.keys(plain);

export async function handleConApi(req: Request, env: Env, url: URL, slug: string, rest: string): Promise<Response> {
  const con = await loadCon(env, slug, rest === 'board');
  // Ausgeschaltetes Modul: Adressen antworten nicht (Daten bleiben erhalten)
  const mod = routeModule(rest);
  if (mod && !modulesOf(con)[mod]) throw new ApiError(404, MODULE_OFF_MSG(mod), { moduleOff: mod });
  // Entwurf und Archiv vor der Zugangsseite: ein Entwurf „gibt es nicht“ (verrät keinen Namen), ein Archiv ist „vorbei“
  if (req.method === 'GET' && VIEW.test(rest) && con.status !== 'active') {
    const who = await orgaOf(req, env, con);
    if (con.status === 'draft' && !who.orga && !(await draftOrga(req, env, con))) throw new ApiError(404, 'Diese Con gibt es nicht.');
    if (con.status === 'archived' && !who.admin) throw new ApiError(410, ARCHIVED_MSG, { archived: true });
  }
  // Geschlossene Pinnwand: Inhalte nur für Angemeldete, Orga und Admins – alle anderen bekommen die Zugangsseite
  if (req.method === 'GET' && VIEW.test(rest) && rest !== 'live' && !(await viewerOk(req, env, con)))
    throw new ApiError(401, CLOSED_VIEW_MSG, { closed: true, gate: await gateInfo(req, env, con) });
  // Live-Verbindung (WebSocket) zum Durable Object dieser Con. Ein WebSocket kann keine Kopfzeilen schicken, und in die Adresse gehören
  // keine Zugangsschlüssel: Das Gerät meldet sich mit der ersten Nachricht an, vorher bekommt es bei geschlossener Pinnwand nichts.
  if (rest === 'live' && req.method === 'GET') { // Entwurf/Archiv sind oben schon geprüft (live gehört zu VIEW)
    const fwd = new Request(req, { headers: new Headers(req.headers) });
    const closed = await boardClosed(env, con);
    fwd.headers.set('x-cv-con', con.id); fwd.headers.set('x-cv-closed', closed ? '1' : '0'); fwd.headers.set('x-cv-rev', closed ? '0' : String(con.rev)); // geschlossen: Stand erst nach der Anmeldung (hub.ts)
    return env.HUB.get(env.HUB.idFromName(con.id)).fetch(fwd);
  }
  const res = await withModules(req, env, { kind: 'con', path: rest, con }, () => route(req, env, url, con, rest));
  if (req.method === 'POST' && res.ok) {
    if (MESSAGE.test(rest)) { const to = res.headers.get('x-notify'); res.headers.delete('x-notify'); if (to) await notifyPersons(env, con.id, to.split(',')); }
    else if (!QUIET.has(rest) && !/^(orga\/)?(anmeldung|einladung|rundmail|textbausteine|rezeptsammlung|rechnungen|ausgaben)/.test(rest) && !/^konto\//.test(rest)) await notify(env, con.id); // Anmeldung ändert dort höchstens Kocheinträge: kommt beim nächsten Nachfragen (bump), ohne Signal bei jedem Andrang
  }
  return res;
}
/** Lesende Adressen mit Inhalten der Pinnwand (bei geschlossener Pinnwand nur für Angemeldete).
 *  Nicht dabei: ics/<tisch> – ein normaler Link ohne Anmeldung (Kalender-App), enthält nur diesen einen Tisch, die Kennung ist nicht zu erraten. */
const VIEW = /^(board|live|stats|games|market|people|meals|chat\/unread|dm\/inbox)(\/|$|\?)/;
/** Für die Zugangsseite: Name der Con, ob und wann man sich anmelden kann, ob Einloggen mit Benutzername geht. */
async function gateInfo(req: Request, env: Env, con: ConRow) {
  const mods = modulesOf(con), s = await loadRegSettings(env, con), w = windowOf(s, con), st = stateOf(s, con), L = await langOf(req, env);
  return {
    name: con.name, registration: mods.anmeldung, regState: st, accounts: mods.konten,
    opensText: st === 'before' && w.opens ? whenText(w.opens, con.time_zone, L) : '',
    inviteOnly: mods.anmeldung && inviteOnly(s, con), publicFromText: s.access === 'phase' && s.publicFrom ? whenText(zonedMs(s.publicFrom.slice(0, 10), s.publicFrom.slice(11), con.time_zone), con.time_zone, L) : '',
  };
}
/** Nachrichten ändern die Pinnwand nicht: nur die Empfänger bekommen ein Signal. */
const MESSAGE = /^(dm|market\/[0-9a-f-]{36}\/message|tables\/[0-9a-f-]{36}\/chat|runde\/einladen)$/;
async function notifyPersons(env: Env, conId: string, ids: string[]) {
  try { await (env.HUB.get(env.HUB.idFromName(conId)) as unknown as { notifyPersons(c: string, ids: string[]): Promise<number> }).notifyPersons(conId, ids); }
  catch (e) { console.error('notifyPersons', e); }
}
/** Nach einer Änderung: neuen Stand an alle verbundenen Geräte. Das Live-Objekt stellt die Pinnwand zusammen und verschickt sie (ausgehend
 *  kostenlos) – die Geräte müssen nicht nachfragen. Fehler hier dürfen nie die Änderung scheitern lassen. */
async function notify(env: Env, conId: string) {
  try { await (env.HUB.get(env.HUB.idFromName(conId)) as unknown as { notify(c: string): Promise<void> }).notify(conId); }
  catch (e) { console.error('notify', e); }
}

/** Entwurf: Anfragen als Person (Name + PIN, Tisch eröffnen …) schicken bewusst keinen Orga-Zugang mit, damit sie nicht als Orga
 *  zählen. Die Pinnwand legt ihn dann in x-cv-orga bei – das öffnet nur die Tür zum Entwurf, gibt aber keine Orga-Rechte. */
async function draftOrga(req: Request, env: Env, con: ConRow) {
  const t = req.headers.get('x-cv-orga');
  return !!t && (await orgaOf(new Request(req.url, { headers: { authorization: 'Bearer ' + t } }), env, con)).orga;
}

/** Im Archiv gesperrt: alles, was Leute sähen oder ihnen Zugang gäbe. Aufräumen (löschen), Zahlungen, Rechnungen und Ausgaben gehen weiter. */
const ARCHIVE_CLOSED = new Set(['orga/keys', 'orga/people/create', 'orga/messages', 'orga/module', 'orga/programm', 'orga/meals', 'orga/mealpolls', 'orga/rooms', 'orga/tische', 'orga/settings', 'orga/schnellauswahl',
  'orga/raumplan/bild', 'orga/raumplan/plaetze', 'orga/raumplan/skizze', 'orga/kochen/eintrag', 'orga/kochen/rezept', 'orga/kueche/links', 'orga/kueche/zaehlung', 'orga/anmeldung/einstellungen', 'orga/einladungen/senden', 'orga/einladungen/manuell', 'orga/rundmail/senden']);

async function route(req: Request, env: Env, url: URL, con: ConRow, rest: string): Promise<Response> {
  const isOrgaPath = rest.startsWith('orga/');
  // Fällig, aber noch nicht umgestellt: Ein Admin darf die Con-Einstellungen noch speichern (z. B. das Ende verschieben)
  if (con.due && req.method === 'POST' && rest === 'orga/settings' && (await orgaOf(req, env, con)).admin) con = { ...con, status: 'active' };
  // Raumplan-Bild: kommt über <img> ohne Zugang mit – auch bei Entwurf und Archiv (nur das Bild, keine Daten)
  const plan = req.method === 'GET' ? rest.match(/^raumplan\/([0-9a-f-]{36})$/) : null;
  if (plan) return planImage(env, con, plan[1], url);
  if (rest === 'kueche' && req.method === 'GET') return kitchenView(req, env, con); // Küchen-Link: prüft Schlüssel, Entwurf, Archiv und Con-Ende selbst
  if (con.status === 'draft' && rest !== 'orga/login' && rest !== 'board' && !(await orgaOf(req, env, con)).orga && !(await draftOrga(req, env, con))) throw new ApiError(404, 'Diese Con gibt es nicht.');
  // Archiviert: nur noch der Admin sieht die Con (nur ansehen); alle anderen bekommen den Hinweis, dass sie vorbei ist.
  // Abmelden von Einladungen geht immer (Datenschutz).
  if (con.status === 'archived' && rest !== 'einladung/abmelden') {
    if (!(await orgaOf(req, env, con)).admin) throw new ApiError(410, ARCHIVED_MSG, { archived: true });
    if (req.method === 'POST' && (ARCHIVE_CLOSED.has(rest) || /^orga\/people\/[^/]+\/(?!delete$)/.test(rest))) throw new ApiError(409, 'Diese Con ist archiviert und lässt sich hier nur noch ansehen. Zum Ändern stell sie auf der Startseite unter „⋯“ auf „Wieder aktiv“.');
    if (req.method === 'POST' && !isOrgaPath && !rest.startsWith('me') && rest !== 'seen') throw new ApiError(403, 'Diese Con ist archiviert, nur noch zum Ansehen.');
  }
  if (req.method === 'POST' && (MESSAGE.test(rest) || rest === 'push/subscribe')) needMessages(con); // „Private Nachrichten löschen“ nach der Con
  await guardPlanning(req, env, con, rest);
  const h = plain[req.method + ' ' + rest];
  if (h) return h(req, env, con, url);
  let m = rest.match(/^tables\/([0-9a-f-]{36})\/chat$/);
  if (m) return (req.method === 'GET' ? getChat : postChat)(req, env, con, m[1]);
  m = rest.match(/^tables\/([0-9a-f-]{36})\/([a-z]+)$/);
  if (m && req.method === 'POST' && tableActions[m[2]]) return tableActions[m[2]](req, env, con, m[1]);
  m = rest.match(/^orga\/people\/([0-9a-f-]{36})\/(pin|rename|remove-pin|delete)$/);
  if (m && req.method === 'POST') return ({ pin: orgaSetPin, rename: orgaRename, 'remove-pin': orgaRemovePin, delete: orgaDelete } as Record<string, HId>)[m[2]](req, env, con, m[1]);
  m = rest.match(/^games\/([0-9a-f-]{36})\/(update|delete)$/);
  if (m && req.method === 'POST') return (m[2] === 'update' ? updateBroughtGame : deleteBroughtGame)(req, env, con, m[1]);
  m = rest.match(/^market\/([0-9a-f-]{36})\/(update|delete|message)$/);
  if (m && req.method === 'POST') return ({ update: updateItem, delete: deleteItem, message: sendMessage } as Record<string, HId>)[m[2]](req, env, con, m[1]);
  m = rest.match(/^meals\/([0-9a-f-]{36})\/answer$/);
  if (m && req.method === 'POST') return answerMeal(req, env, con, m[1]);
  m = rest.match(/^orga\/mealpolls\/([0-9a-f-]{36})\/(delete|report)$/);
  if (m) return (m[2] === 'delete' ? deleteMealPoll : mealReport)(req, env, con, m[1]);
  m = rest.match(/^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/mail$/);
  if (m && req.method === 'POST') return regMail(req, env, con, m[1]);
  m = rest.match(/^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/auskunft(\/senden)?$/);
  if (m && req.method === 'POST') return (m[2] ? dataReportSend : dataReportPreview)(req, env, con, m[1]);
  m = rest.match(/^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/buchung(\/vorschau)?$/);
  if (m && req.method === 'POST') return (m[2] ? bookingPreview : bookingSave)(req, env, con, m[1]);
  m = rest.match(/^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/zugang$/);
  if (m && req.method === 'POST') return accessSend(req, env, con, m[1]);
  m = rest.match(/^orga\/anmeldung\/person\/([0-9a-f-]{36})\/zugang-zuruecksetzen$/);
  if (m && req.method === 'POST') return accessReset(req, env, con, m[1]);
  if (rest === 'orga/anmeldung/papierkorb' && req.method === 'GET') { await requireOrga(req, env, con); return trashList(env, con); }
  m = rest.match(/^orga\/anmeldung\/papierkorb\/([0-9a-f-]{36})\/(zurueck|loeschen)$/);
  if (m && req.method === 'POST') { await requireOrga(req, env, con); return m[2] === 'zurueck' ? trashRestore(req, env, con, m[1]) : trashErase(env, con, m[1]); }
  m = rest.match(/^orga\/anmeldung\/reg\/([0-9a-f-]{36})\/eingang$/);
  if (m && req.method === 'POST') return bankBook(req, env, con, m[1]);
  m = rest.match(/^orga\/anmeldung\/reg\/([0-9a-f-]{36})(\/delete)?$/);
  if (m && req.method === 'POST') return (m[2] ? regDelete : regUpdate)(req, env, con, m[1]);
  m = rest.match(/^orga\/anmeldung\/person\/([0-9a-f-]{36})\/(zimmer|checkin|pinnwand|angaben|essen|helfer)$/);
  if (m && req.method === 'POST') return ({ zimmer: assignRoom, checkin: checkIn, pinnwand: linkBoard, angaben: personFacts, essen: personMeal, helfer: personHelper } as Record<string, HId>)[m[2]](req, env, con, m[1]);
  m = rest.match(/^orga\/anmeldung\/(zimmerarten|zimmer)\/([0-9a-f-]{36})(\/delete)?$/);
  if (m && req.method === 'POST') {
    if (m[1] === 'zimmerarten' && m[3]) return deleteLodgingType(req, env, con, m[2]);
    if (m[1] === 'zimmer' && !m[3]) return renameLodging(req, env, con, m[2]);
  }
  m = rest.match(/^orga\/rechnungen\/([0-9a-f-]{36})\/(pdf|stornieren|senden)$/);
  if (m && req.method === (m[2] === 'pdf' ? 'GET' : 'POST')) return ({ pdf: rechnungPdf, stornieren: rechnungCancel, senden: rechnungSend } as Record<string, HId>)[m[2]](req, env, con, m[1]);
  m = rest.match(/^anmeldung\/rechnung\/([0-9a-f-]{36})$/);
  if (m && req.method === 'GET') return myInvoicePdf(req, env, con, m[1]);
  m = rest.match(/^ics\/([0-9a-f-]{36})$/);
  if (m && req.method === 'GET') return ics(req, env, con, url, m[1]);
  throw new ApiError(404, 'Unbekannte Adresse.');
}
