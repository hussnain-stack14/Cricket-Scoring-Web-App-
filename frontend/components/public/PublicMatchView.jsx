'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Cloud, RefreshCw } from 'lucide-react';
import { Avatar } from '../ui';
import CreaseLogo from '../CreaseLogo';

function updatedAt(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? `${new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(date)} UTC`
    : 'Not available';
}

function LiveInnings({ inning, active }) {
  return (
    <section className={`public-innings-card${active ? ' is-current' : ''}`}>
      <div className="public-innings-heading">
        <div>
          <span>{active ? 'Current innings' : `Innings ${inning.number}`}</span>
          <h2>{inning.battingTeam}</h2>
        </div>
        <strong className="public-score">
          {inning.runs}/{inning.wickets}
        </strong>
      </div>
      <div className="public-innings-summary">
        <span>
          Overs <strong>{inning.overs}</strong>
        </span>
        <span>
          Run rate <strong>{inning.runRate}</strong>
        </span>
        {inning.number === 2 && inning.target !== null && (
          <span>
            Target <strong>{inning.target}</strong>
          </span>
        )}
      </div>
      {inning.number === 2 && inning.runsLeft !== null && (
        <p className="public-chase-line">
          {inning.runsLeft} runs needed from {inning.ballsLeft} balls
          {inning.requiredRunRate !== null && ` · Required rate ${inning.requiredRunRate}`}
        </p>
      )}
      <div className="public-live-details">
        <div>
          <h3>Batting</h3>
          {inning.batters.length ? (
            <div className="public-figures">
              {inning.batters.map((batter) => (
                <div className="public-figure-row" key={`${batter.name}-${batter.runs}`}>
                  <strong>{batter.name}</strong>
                  <span>
                    {batter.runs} ({batter.balls}) · SR {batter.strikeRate}
                    {batter.dismissal !== 'Not out' ? ` · ${batter.dismissal}` : ''}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="public-muted">Waiting for the first delivery.</p>
          )}
        </div>
        <div>
          <h3>Bowling</h3>
          {inning.bowlers.length ? (
            <div className="public-figures">
              {inning.bowlers.map((bowler) => (
                <div className="public-figure-row" key={`${bowler.name}-${bowler.overs}`}>
                  <strong>{bowler.name}</strong>
                  <span>
                    {bowler.overs} overs · {bowler.runs} runs · {bowler.wickets} wickets
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="public-muted">Bowling figures will appear here.</p>
          )}
        </div>
      </div>
      <p className="public-extras">
        Extras: {inning.extras.wide + inning.extras.noBall + inning.extras.bye + inning.extras.legBye}
        {' · '}Wd {inning.extras.wide} · Nb {inning.extras.noBall} · B {inning.extras.bye} · Lb{' '}
        {inning.extras.legBye}
      </p>
      {active && inning.currentBowler && (
        <p className="public-current-bowler">
          Current bowler: <strong>{inning.currentBowler.name}</strong>
        </p>
      )}
      {active && inning.partnership > 0 && (
        <p className="public-current-bowler">
          Current partnership: <strong>{inning.partnership} runs</strong>
        </p>
      )}
      {active && inning.recentDeliveries.length > 0 && (
        <div className="public-recent">
          <h3>Recent balls</h3>
          <div className="public-ball-list">
            {inning.recentDeliveries.map((ball, index) => (
              <span
                key={`${ball.label}-${index}`}
                className={ball.wicket ? 'public-ball wicket' : ''}
                title={ball.wicket ? `Wicket: ${ball.wicket}` : ball.extra || undefined}
              >
                {ball.wicket ? 'W' : ball.runs}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Scorecard({ scorecard }) {
  if (!scorecard) return <p className="public-muted">The final scorecard is not available yet.</p>;
  return (
    <div className="public-scorecard-list">
      {scorecard.toss && <p className="public-scorecard-meta">Toss: {scorecard.toss}</p>}
      {scorecard.playerOfTheMatch && (
        <p className="public-scorecard-meta">
          Player of the match: <strong>{scorecard.playerOfTheMatch}</strong>
        </p>
      )}
      {scorecard.innings.map((inning, index) => (
        <section className="public-scorecard-innings" key={`${inning.team}-${index}`}>
          <div className="public-scorecard-title">
            <div>
              <h2>{inning.team}</h2>
              <p>vs {inning.opponent}</p>
            </div>
            <strong>
              {inning.score} <small>({inning.overs} overs)</small>
            </strong>
          </div>
          <h3>Batting</h3>
          <div className="public-scorecard-table">
            <div className="public-scorecard-row is-labels">
              <span>Batter</span>
              <span>Dismissal</span>
              <span>R</span>
              <span>B</span>
              <span>4s</span>
              <span>6s</span>
              <span>SR</span>
            </div>
            {inning.batters.map((batter, row) => (
              <div className="public-scorecard-row" key={`${batter.name}-${row}`}>
                <strong>{batter.name}</strong>
                <span>{batter.dismissal}</span>
                <span>{batter.runs}</span>
                <span>{batter.balls}</span>
                <span>{batter.fours}</span>
                <span>{batter.sixes}</span>
                <span>{batter.strikeRate}</span>
              </div>
            ))}
          </div>
          <h3>Bowling</h3>
          <div className="public-scorecard-table bowling">
            <div className="public-scorecard-row is-labels">
              <span>Bowler</span>
              <span>O</span>
              <span>M</span>
              <span>R</span>
              <span>W</span>
              <span>ER</span>
            </div>
            {inning.bowlers.map((bowler, row) => (
              <div className="public-scorecard-row" key={`${bowler.name}-${row}`}>
                <strong>{bowler.name}</strong>
                <span>{bowler.overs}</span>
                <span>{bowler.maidens}</span>
                <span>{bowler.runs}</span>
                <span>{bowler.wickets}</span>
                <span>{bowler.economy}</span>
              </div>
            ))}
          </div>
          <p className="public-extras">
            Extras: {inning.extras.total} ({inning.extras.label})
          </p>
          {inning.falls.length > 0 && (
            <p className="public-extras">
              Fall of wickets:{' '}
              {inning.falls
                .map((fall) => `${fall.score} (${fall.batter}, ${fall.overs} overs)`)
                .join(', ')}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

export default function PublicMatchView({ token, initialMatch }) {
  const [match, setMatch] = useState(initialMatch);
  const [connection, setConnection] = useState('connected');
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (match.match.status !== 'live') return undefined;
    let active = true;
    let timer;
    let failures = 0;
    let controller;

    async function poll() {
      controller = new AbortController();
      try {
        const response = await fetch(`/api/public/match/${encodeURIComponent(token)}`, {
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller.signal,
        });
        if (response.status === 404) {
          if (active) setUnavailable(true);
          return;
        }
        if (!response.ok) throw new Error('Public match update failed.');
        const latest = await response.json();
        if (!active) return;
        setMatch(latest);
        setConnection('connected');
        failures = 0;
        if (latest.match.status !== 'live') return;
      } catch {
        if (!active || controller.signal.aborted) return;
        failures += 1;
        setConnection(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'retrying');
      }
      if (active) {
        const delay = failures ? Math.min(30_000, 5_000 * 2 ** Math.min(failures, 3)) : 5_000;
        timer = window.setTimeout(poll, delay);
      }
    }

    timer = window.setTimeout(poll, 5_000);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [match.match.status, token]);

  if (unavailable)
    return (
      <main className="public-share-shell">
        <header className="public-share-brand">
          <Link href="/" aria-label="Crease home">
            <CreaseLogo size="small" />
          </Link>
        </header>
        <section className="public-share-card public-share-unavailable">
          <h1>This sharing link is no longer available</h1>
          <p>The team may have turned off sharing or the link may have expired.</p>
        </section>
      </main>
    );

  const live = match.match.status === 'live';
  return (
    <main className="public-share-shell">
      <header className="public-share-brand">
        <Link href="/" aria-label="Crease home">
          <CreaseLogo size="small" />
        </Link>
        <span className="public-viewer-label">Public match view</span>
      </header>
      <section className="public-share-card public-match-heading">
        <h1 className="sr-only">
          {match.match.teams.map((team) => team.name).join(' vs ')}
        </h1>
        <div className="public-match-teams">
          {match.match.teams.map((team, index) => (
            <div className="public-match-team-wrap" key={`${team.name}-${index}`}>
              <div className="public-match-team">
                <Avatar name={team.name} src={team.logo} kind="team" />
                <strong>{team.name}</strong>
              </div>
              {index === 0 && <span className="public-match-vs">vs</span>}
            </div>
          ))}
        </div>
        <div className="public-match-status-row">
          <span className={`public-match-status ${live ? 'live' : 'completed'}`}>
            {live ? <span className="public-live-dot" /> : <Cloud size={14} />}
            {live ? 'Live' : 'Completed'}
          </span>
          <span>{match.match.format || 'Cricket match'}</span>
          {match.match.venue && <span>{match.match.venue}</span>}
        </div>
        {match.match.date && <p className="public-match-date">{match.match.date}</p>}
        {!live && match.result && <h1 className="public-match-result">{match.result}</h1>}
        <div className={`public-update-status ${connection}`} role="status" aria-live="polite">
          <RefreshCw size={14} aria-hidden="true" />
          {connection === 'connected'
            ? `Updated ${updatedAt(match.lastUpdated)}`
            : connection === 'offline'
              ? `You’re offline · Last update ${updatedAt(match.lastUpdated)}`
              : `Reconnecting · Last update ${updatedAt(match.lastUpdated)}`}
        </div>
      </section>
      {live ? (
        match.innings.length ? (
          <div className="public-live-innings">
            {match.innings.map((inning, index) => (
              <LiveInnings
                key={`${inning.number}-${index}`}
                inning={inning}
                active={index === match.innings.length - 1}
              />
            ))}
          </div>
        ) : (
          <section className="public-share-card">
            <p className="public-muted">The live score is waiting to sync from the scorer’s device.</p>
          </section>
        )
      ) : (
        <section className="public-share-card public-final-scorecard">
          <h2>Final scorecard</h2>
          <Scorecard scorecard={match.scorecard} />
        </section>
      )}
      <footer className="public-share-footer">Shared with Crease</footer>
    </main>
  );
}
