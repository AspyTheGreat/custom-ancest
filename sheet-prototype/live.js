// SPDX-FileCopyrightText: 2026 Contributors to nat1 (see AUTHORS) <https://github.com/AspyTheGreat/custom-ancest>
// SPDX-License-Identifier: AGPL-3.0-or-later

const namespace = 'nat1-character-sheet';
const version = 1;
const saveStates = ['saved', 'saving', 'error', 'conflict'];
const syncStates = ['unavailable', 'in-sync', 'database-changed', 'github-changed', 'both-changed'];

export function createLiveSheet(host, fields, { onData, onSave, onSync, onInitiative }) {
  const params = new URLSearchParams(host.location.search);
  const reference = `${params.get('campaign') ?? ''}/${params.get('character') ?? ''}`;
  const expectedRow = params.get('row');
  const origin = host.location.origin;
  const parent = host.parent;
  let document;
  let revision = -1;
  let sequence = 0;
  let campaign;
  let invalidSnapshot = false;

  function send(type, data) {
    parent.postMessage({ namespace, version, type, characterId: reference, ...(data !== undefined && { data }) }, origin);
  }

  function receive(event) {
    const message = event.data;
    if (event.origin !== origin || event.source !== parent || message?.namespace !== namespace ||
      message.version !== version || message.characterId !== reference) return;
    const data = message.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    if (message.type === 'character-data') {
      if (!Number.isSafeInteger(data.revision) || data.revision < revision ||
        !Number.isSafeInteger(data.editSequence) || data.editSequence < sequence ||
        typeof data.campaign !== 'string') return;
      const valid = expectedRow
        ? data.creator === true && data.rowId === expectedRow && fields.validCreatorDocument(data.character, data.documentId)
        : data.creator !== true && fields.validDocument(data.character, reference);
      if (valid) {
        const prior = document;
        document = structuredClone(data.character);
        campaign = data.campaign;
        try {
          onData(document, campaign);
          revision = data.revision;
          sequence = data.editSequence;
          invalidSnapshot = false;
          return;
        } catch {
          document = prior;
        }
      }
      invalidSnapshot = true;
      onSave({ state: 'error', message: 'The room supplied a character document this editor could not open.', retry: true });
    } else if (message.type === 'character-save-status' && saveStates.includes(data.state) &&
      typeof data.message === 'string' && typeof data.retry === 'boolean' && typeof data.discard === 'boolean') {
      if (!invalidSnapshot || data.state !== 'saved') onSave(data);
    } else if (message.type === 'character-sync-status' && syncStates.includes(data.state) &&
      typeof data.message === 'string' && typeof data.canManage === 'boolean' &&
      typeof data.busy === 'boolean' && typeof data.editing === 'boolean') {
      if (!expectedRow && data.repository !== false) onSync(data);
    } else if (message.type === 'initiative-roll-status') {
      const choices = Array.isArray(data.choices) && data.choices.every(choice =>
        typeof choice?.tokenId === 'string' && fields.rowId.test(choice.tokenId) && typeof choice.name === 'string')
        ? data.choices : [];
      onInitiative({ message: typeof data.message === 'string' ? data.message : '', choices });
    }
  }

  return {
    start() {
      if (parent === host || !fields.reference.test(reference) ||
        (expectedRow !== null && (!fields.rowId.test(expectedRow) || !fields.creatorReference.test(reference)))) {
        onSave({ state: 'error', message: 'Open this live character sheet from its VTT room.' });
        return;
      }
      host.addEventListener('message', receive);
      send('ready');
    },
    canEdit(path) { return Boolean(document && fields.liveValidator(document, path)); },
    value(path) { return fields.liveValue(document, path); },
    edit(path, before, value) {
      if (!document || !fields.scalar(before) || !fields.liveValidator(document, path)?.(value)) return false;
      if (fields.liveValue(document, path) === value) return true;
      if (!fields.applyLive(document, { path, value })) return false;
      onSave({ state: 'saving', message: '' });
      send('character-update', { path, before, value, revision, sequence: ++sequence, text: typeof value === 'string', items: [] });
      onData(document, campaign);
      return true;
    },
    retry() { send('character-retry'); },
    discard() { send('character-discard'); },
    sync(action) { if (!expectedRow && document) send('character-sync', action); },
    roll(tokenId) { if (document) send('initiative-roll-request', tokenId); },
  };
}
