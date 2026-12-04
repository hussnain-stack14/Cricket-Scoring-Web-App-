'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Plus, Pencil, ChartNoAxesCombined } from 'lucide-react';
import { deleteRecord, saveRecord, saveTeam } from '../lib/db';
import { Avatar, Button, Empty, Field, Select, Sheet, playerLabel } from './ui';
import { prepareProfileImage } from '../lib/profileImages';
import TeamStatistics from './TeamStatistics';

function ProfileImageControl({ kind, name, image, processing, error, onSelect, onRemove }) {
  const isTeam = kind === 'team';
  const label = isTeam ? 'Team logo' : 'Player picture';
  return (
    <div className="profile-image-field">
      <div className="profile-image-preview">
        <Avatar name={name || (isTeam ? 'Team' : 'Player')} src={image} kind={kind} />
        <span>{isTeam ? 'Logo preview' : 'Picture preview'}</span>
      </div>
      <div className="profile-image-input">
        <Field label={label}>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={processing}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onSelect(file);
            }}
          />
        </Field>
        {image && (
          <Button type="button" secondary disabled={processing} onClick={onRemove}>
            Remove {isTeam ? 'logo' : 'picture'}
          </Button>
        )}
        <p className="help">
          JPG, PNG, or WebP up to 5 MB. Images are resized for offline use and sync.
        </p>
        {processing && <p role="status">Preparing image…</p>}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function sameIds(left, right) {
  return left.length === right.length && left.every((id) => right.includes(id));
}

export default function People({ screen, w, data, run, error, session }) {
  const base = '/app';
  const canDelete = !session || session.role === 'owner';
  const [sort, setSort] = useState('name');
  const isTeam = screen === 'teams',
    [edit, setEdit] = useState(null),
    [statisticsTeam, setStatisticsTeam] = useState(null),
    [deleting, setDeleting] = useState(false),
    [members, setMembers] = useState([]),
    [query, setQuery] = useState(''),
    [role, setRole] = useState(''),
    [team, setTeam] = useState(''),
    [archived, setArchived] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileImageError, setProfileImageError] = useState('');
  const rows = data[screen].filter(
    (p) =>
      !!p.archived === archived &&
      p.name.toLowerCase().includes(query.toLowerCase()) &&
      (isTeam ||
        ((!role || p.role === role) &&
          (!team || data.memberships.some((m) => m.playerId === p.id && m.teamId === team)))),
  );
  rows.sort((a, b) =>
    sort === 'role'
      ? (a.role || '').localeCompare(b.role || '') || a.name.localeCompare(b.name)
      : a.name.localeCompare(b.name),
  );
  const activeCount = data[screen].filter((p) => !p.archived).length;
  const hasHistory =
    edit?.id &&
    data.matches.some((m) =>
      m.teams.some((t) => (isTeam ? t.id === edit.id : t.squad.some((p) => p.id === edit.id))),
    );
  useEffect(() => {
    if (isTeam) return;
    const editId = new URLSearchParams(window.location.search).get('edit');
    const player = data.players.find((item) => item.id === editId);
    if (!player) return;
    open(player);
    const url = new URL(window.location.href);
    url.searchParams.delete('edit');
    window.history.replaceState(null, '', url);
  }, [data.players, isTeam]);
  if (isTeam && statisticsTeam) {
    return (
      <TeamStatistics
        team={statisticsTeam}
        data={data}
        session={session}
        onBack={() => setStatisticsTeam(null)}
        onEdit={() => {
          const currentTeam = data.teams.find((item) => item.id === statisticsTeam.id);
          if (!currentTeam) return;
          setStatisticsTeam(null);
          open(currentTeam);
        }}
      />
    );
  }
  function open(p = {}) {
    setDeleting(false);
    setHasChanges(false);
    setProfileImageError('');
    setEdit(
      isTeam
        ? { name: '', captain: '', keeper: '', ...p }
        : { name: '', role: 'Batter', battingStyle: 'Right handed', bowlingStyle: '', ...p },
    );
    setMembers(data.memberships.filter((m) => m.teamId === p.id).map((m) => m.playerId));
  }
  const set = (k, v) => {
    setHasChanges(true);
    setEdit((x) => ({ ...x, [k]: v }));
  };
  function closeEditor() {
    if (processingImage || savingProfile) return;
    if (hasChanges && !window.confirm('Discard your unsaved profile changes?')) return;
    setEdit(null);
    setDeleting(false);
    setProfileImageError('');
  }
  async function selectProfileImage(file) {
    setProfileImageError('');
    setProcessingImage(true);
    try {
      const image = await prepareProfileImage(file);
      set(isTeam ? 'logo' : 'photo', image);
    } catch (imageError) {
      setProfileImageError(imageError.message);
    } finally {
      setProcessingImage(false);
    }
  }
  return (
    <section
      className={`people-directory ${isTeam ? 'teams-directory' : 'players-directory'}`}
    >
      <div className={`row ${isTeam ? 'teams-directory-heading' : 'players-directory-heading'}`}>
        {isTeam ? (
          <div className="teams-directory-summary">
            <p>
              <strong>{activeCount}</strong> active teams
            </p>
            <span>Manage your squads and team performance.</span>
          </div>
        ) : (
          <p>
            <strong>{activeCount}</strong> active players
          </p>
        )}
        <Button onClick={() => open()}>
          <Plus size={18} />
          Add {isTeam ? 'team' : 'player'}
        </Button>
      </div>
      {!isTeam && (
        <div className="people-filters">
          <Field
            label={`Search ${screen}`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name"
          />
          <Select
            label="Team filter"
            value={team}
            onChange={(e) => setTeam(e.target.value)}
            options={data.teams}
          />
          <Select
            label="Role filter"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            options={['Batter', 'Bowler', 'All-rounder', 'Wicketkeeper']}
          />
          <Select
            label="Sort by"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            options={[
              { id: 'name', name: 'Name' },
              { id: 'role', name: 'Role' },
            ]}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={archived}
              onChange={(e) => setArchived(e.target.checked)}
            />
            Show archived players
          </label>
        </div>
      )}
      {isTeam && (
        <div className="people-filters teams-filters">
          <Field
            label={`Search ${screen}`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name"
          />
          <Select
            label="Sort by"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            options={[
              { id: 'name', name: 'Name' },
              { id: 'role', name: 'Role' },
            ]}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={archived}
              onChange={(e) => setArchived(e.target.checked)}
            />
            Show archived teams
          </label>
        </div>
      )}
      <div className="list">
        {rows.map((p) => (
          <div className="person-row" key={p.id}>
            <Avatar
              name={p.name}
              src={isTeam ? p.logo : p.photo}
              kind={isTeam ? 'team' : 'player'}
            />
            <div className="grow">
              {isTeam ? (
                <strong>{p.name}</strong>
              ) : (
                <Link className="name-link" href={`${base}/player/?id=${p.id}`}>
                  {p.name}
                </Link>
              )}
              <p>
                {isTeam
                  ? `${data.memberships.filter((m) => m.teamId === p.id).length} squad members`
                  : p.role}
              </p>
              {!isTeam && (
                <small>
                  {data.teams
                    .filter((t) =>
                      data.memberships.some((m) => m.teamId === t.id && m.playerId === p.id),
                    )
                    .map((t) => t.name)
                    .join(' · ') || 'No team yet'}
                </small>
              )}
            </div>
            {isTeam && (
              <Button
                secondary
                compact
                onClick={() =>
                  setStatisticsTeam({
                    ...p,
                    squad: data.memberships
                      .filter((membership) => membership.teamId === p.id)
                      .map((membership) =>
                        data.players.find((player) => player.id === membership.playerId),
                      )
                      .filter(Boolean),
                  })
                }
              >
                <ChartNoAxesCombined size={15} aria-hidden="true" />
                Statistics
              </Button>
            )}
            <button className="icon-button" aria-label={`Edit ${p.name}`} onClick={() => open(p)}>
              <Pencil size={18} />
            </button>
          </div>
        ))}
      </div>
      {!rows.length && (
        <Empty title={`No ${archived ? 'archived ' : ''}${screen} yet`}>
          Use Add {isTeam ? 'team' : 'player'} to build your own local scorebook.
        </Empty>
      )}
      {edit && (
        <Sheet
          title={`${edit.id ? 'Edit' : 'Add'} ${isTeam ? 'team' : 'player'}`}
          close={closeEditor}
        >
          <>
            {error && (
              <p role="alert" className="notice error">
                {error}
              </p>
            )}
          </>
          {deleting ? (
            <>
              <p>
                {deleting === 'archive'
                  ? `${edit.archived ? 'Restore' : 'Archive'} ${edit.name}? Historical matches and statistics will be preserved.`
                  : `Permanently delete ${edit.name}? This cannot be undone. Records used by match history cannot be deleted; archive those instead.`}
              </p>
              <div className="actions">
                <Button
                  danger
                  onClick={async () => {
                    if (
                      await run(() =>
                        deleting === 'archive'
                          ? saveRecord(w.id, screen, { ...edit, archived: !edit.archived })
                          : deleteRecord(w.id, screen, edit.id),
                      )
                    ) {
                      setEdit(null);
                      setDeleting(false);
                    }
                  }}
                >
                  {deleting === 'archive'
                    ? edit.archived
                      ? 'Confirm restore'
                      : 'Confirm archive'
                    : 'Permanently delete'}
                </Button>
                <Button secondary onClick={() => setDeleting(false)}>
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (processingImage || savingProfile) return;
                  setSavingProfile(true);
                  try {
                    const saved = await run(() => {
                      if (!isTeam) return saveRecord(w.id, 'players', edit);
                      const originalTeam = data.teams.find((item) => item.id === edit.id);
                      const originalMembers = data.memberships
                        .filter((membership) => membership.teamId === edit.id)
                        .map((membership) => membership.playerId);
                      const profileOnly =
                        !!edit.id &&
                        originalTeam &&
                        sameIds(members, originalMembers) &&
                        (edit.captain || '') === (originalTeam.captain || '') &&
                        (edit.keeper || '') === (originalTeam.keeper || '');
                      return profileOnly
                        ? saveRecord(w.id, 'teams', edit)
                        : saveTeam(w.id, edit, members);
                    });
                    if (saved) {
                      setEdit(null);
                      setHasChanges(false);
                      setProfileImageError('');
                    }
                  } finally {
                    setSavingProfile(false);
                  }
                }}
              >
                <Field
                  label="Name"
                  required
                  maxLength={100}
                  value={edit.name}
                  onChange={(e) => set('name', e.target.value)}
                />
                <ProfileImageControl
                  kind={isTeam ? 'team' : 'player'}
                  name={edit.name}
                  image={isTeam ? edit.logo : edit.photo}
                  processing={processingImage}
                  error={profileImageError}
                  onSelect={selectProfileImage}
                  onRemove={() => {
                    set(isTeam ? 'logo' : 'photo', null);
                    setProfileImageError('');
                  }}
                />
                {isTeam ? (
                  <>
                    <h3>Squad members</h3>
                    {!data.players.length && <p>Add players from the Players tab first.</p>}
                    <div className="squad-list">
                      {data.players
                        .filter((p) => !p.archived || members.includes(p.id))
                        .map((p) => (
                          <label className="check" key={p.id}>
                            <input
                              type="checkbox"
                              checked={members.includes(p.id)}
                              onChange={(e) => {
                                setMembers(
                                  e.target.checked
                                    ? [...members, p.id]
                                    : members.filter((id) => id !== p.id),
                                );
                                setHasChanges(true);
                                if (!e.target.checked) {
                                  if (edit.captain === p.id) set('captain', '');
                                  if (edit.keeper === p.id) set('keeper', '');
                                }
                              }}
                            />
                            {p.name}
                          </label>
                        ))}
                    </div>
                    <Select
                      label="Captain (optional)"
                      value={edit.captain}
                      onChange={(e) => set('captain', e.target.value)}
                      options={data.players.filter((p) => members.includes(p.id)).map(playerLabel)}
                    />
                    <Select
                      label="Wicketkeeper (optional)"
                      value={edit.keeper}
                      onChange={(e) => set('keeper', e.target.value)}
                      options={data.players.filter((p) => members.includes(p.id)).map(playerLabel)}
                    />
                  </>
                ) : (
                  <>
                    <Select
                      label="Role"
                      required
                      value={edit.role}
                      onChange={(e) => set('role', e.target.value)}
                      options={['Batter', 'Bowler', 'All-rounder', 'Wicketkeeper']}
                    />
                    <Select
                      label="Batting style"
                      required
                      value={edit.battingStyle}
                      onChange={(e) => set('battingStyle', e.target.value)}
                      options={['Right handed', 'Left handed']}
                    />
                    <Field
                      label="Bowling style (optional)"
                      maxLength={100}
                      value={edit.bowlingStyle}
                      onChange={(e) => set('bowlingStyle', e.target.value)}
                    />
                  </>
                )}
                <div className="actions">
                  <Button disabled={savingProfile || processingImage}>
                    {savingProfile ? 'Saving…' : `Save ${isTeam ? 'team' : 'player'}`}
                  </Button>
                  <Button
                    type="button"
                    secondary
                    disabled={savingProfile || processingImage}
                    onClick={closeEditor}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
              {edit.id && canDelete && (
                <>
                  <Button
                    secondary
                    danger
                    disabled={savingProfile || processingImage}
                    onClick={() => setDeleting('archive')}
                  >
                    {edit.archived ? 'Restore' : 'Archive'} {isTeam ? 'team' : 'player'}
                  </Button>
                  <Button
                    secondary
                    danger
                    disabled={hasHistory || savingProfile || processingImage}
                    onClick={() => setDeleting(true)}
                  >
                    Delete {isTeam ? 'team' : 'player'}
                  </Button>
                </>
              )}
              <p className="help">
                Archiving preserves every historical match and player reference.
              </p>
            </>
          )}
        </Sheet>
      )}
    </section>
  );
}
