'use strict';
(function (host) {
  const sourceFields = ['version', 'name', 'contact', 'headline', 'summary', 'skills', 'certifications', 'education'];
  const roleFields = ['company', 'title', 'start', 'end'];
  const copy = value => JSON.parse(JSON.stringify(value));

  function validate(profile) {
    if (!profile || typeof profile !== 'object' || !Array.isArray(profile.roles) || !profile.roles.length)
      throw Error('Use a source with at least one role.');
    for (const field of sourceFields) {
      if (typeof profile[field] !== 'string' || !profile[field].trim())
        throw Error('Complete the source field: ' + field + '.');
    }
    const seen = new Set();
    for (const role of profile.roles) {
      if (typeof role.id !== 'string' || !role.id.trim() || seen.has(role.id))
        throw Error('Each role needs a unique stable ID.');
      seen.add(role.id);
      for (const field of roleFields) {
        if (typeof role[field] !== 'string' || !role[field].trim())
          throw Error('Complete ' + role.id + ': ' + field + '.');
      }
      if (!Array.isArray(role.bullets) || !role.bullets.length)
        throw Error('Each role needs source bullets.');
      for (const bullet of role.bullets) {
        if (typeof bullet.id !== 'string' || !bullet.id.trim() || seen.has(bullet.id))
          throw Error('Each bullet needs a unique stable ID.');
        seen.add(bullet.id);
        if (typeof bullet.text !== 'string' || !bullet.text.trim() || typeof bullet.approved !== 'boolean')
          throw Error('Check wording and approval for ' + bullet.id + '.');
      }
    }
    return profile;
  }

  function changes(before, after) {
    if (before) validate(before);
    validate(after);
    const entries = [];
    const add = (id, label, oldValue, newValue, kind, roleId, bulletId) => {
      if (oldValue !== newValue)
        entries.push({id, label, oldValue: oldValue ?? '(none)', newValue: newValue ?? '(removed)', kind, roleId, bulletId});
    };
    for (const field of sourceFields)
      add('source/' + field, 'Source / ' + field, before?.[field], after[field], 'field');
    const oldRoles = new Map((before?.roles || []).map(role => [role.id, role]));
    const newRoles = new Map(after.roles.map(role => [role.id, role]));
    for (const roleId of new Set([...oldRoles.keys(), ...newRoles.keys()])) {
      const oldRole = oldRoles.get(roleId), newRole = newRoles.get(roleId);
      for (const field of roleFields)
        add(roleId + '/' + field, roleId + ' / ' + field, oldRole?.[field], newRole?.[field], 'field', roleId);
      const oldBullets = new Map((oldRole?.bullets || []).map(b => [b.id, b]));
      const newBullets = new Map((newRole?.bullets || []).map(b => [b.id, b]));
      for (const bulletId of new Set([...oldBullets.keys(), ...newBullets.keys()])) {
        const prev = oldBullets.get(bulletId), next = newBullets.get(bulletId);
        add(roleId + '/' + bulletId, roleId + ' / ' + bulletId, prev?.text, next?.text,
          'bullet', roleId, bulletId);
        if (prev?.approved !== next?.approved)
          add(roleId + '/' + bulletId + '/approval', roleId + ' / ' + bulletId + ' / approved',
            String(prev?.approved ?? '(none)'), String(next?.approved ?? '(removed)'),
            'field', roleId, bulletId);
      }
    }
    return entries;
  }

  function reviewNeeded(entries) {
    return entries.filter(entry => entry.kind === 'bullet' && entry.newValue !== '(removed)');
  }

  function requireReviewed(entries, reviewed) {
    const missing = reviewNeeded(entries).filter(entry => !reviewed.has(entry.id));
    if (missing.length)
      throw Error('Review the changed wording for: ' + missing.map(entry => entry.label).join(', ') + '.');
    return true;
  }

  function forkDraft(current, saved, newProfile, newId) {
    validate(newProfile);
    const prior = copy(saved), original = copy(current);
    const existing = prior.find(item => item.id === original.id);
    if (!original.demo) {
      if (!existing) prior.unshift(original);
      else if (JSON.stringify(existing) !== JSON.stringify(original))
        prior.unshift({...original, id: newId()});
    }
    const selected = {};
    for (const role of newProfile.roles) {
      selected[role.id] = role.bullets.filter(b => b.approved).map(b => b.id);
      if (!selected[role.id].length)
        throw Error('Approve at least one source bullet for ' + role.id + '.');
    }
    const next = {...original, id: newId(), profile: copy(newProfile), selected,
      verified: true, proceed: false, demo: false, ratings: []};
    return {saved: prior, next};
  }

  const api = {validate, changes, reviewNeeded, requireReviewed, forkDraft};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (host) host.FolioSource = api;
})(typeof window !== 'undefined' ? window : null);
