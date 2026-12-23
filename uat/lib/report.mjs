/** Writes the report an agent or a person reads after a run */

const cell = text => String(text ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');

/** What the suite cannot see. Repeated in every report, so that a green run is not over-read */
export const NOT_COVERED = [
  'How it sounds: the suite only sees which sound files the game starts. A person has to listen.',
  'How it looks: models, colours, warp tunnel and explosions need somebody to look at the screenshots.',
  'Enemy tactics: flight paths, firing rate and aim of enemies that act by themselves.',
  'Speed on a real display: the clock is stepped and drawing is done in software.',
  'Real gamepads, touch screens and vibration: the browser APIs are simulated.',
  'Browsers other than Chromium, and the production build.',
  'The pace of the raids: whether there is time enough, and whether it is exciting, only a player can say.',
  'The companion controller and system damage: not in the game yet, and not specified.',
];

export function markdown({ date, filters, seconds, journeys }) {
  const count = status => journeys.filter(j => j.status === status).length;
  const statuses = ['pass', 'known failure', 'unexpected pass', 'not checked', 'fail', 'error', 'not run'];
  const active = Object.entries(filters).filter(([, v]) => v).map(([k, v]) => `--${k} ${v}`);
  const lines = [
    '# UAT report', '',
    `${date}, ${seconds} s. Journeys: ${statuses.filter(count).map(s => `${count(s)} ${s}`).join(', ')}.`, '',
  ];
  if (active.length) lines.push(`Partial run: ${active.join(' ')}`, '');

  lines.push('| Journey | Seed | Result | Time | Repeated taps |', '|---|---|---|---|---|');
  for (const j of journeys) lines.push(`| ${j.name} | ${j.seed} | ${j.status} | ${j.seconds} s | ${j.repeatedTaps} |`);
  const repeated = journeys.reduce((sum, j) => sum + j.repeatedTaps, 0);
  if (repeated > 0) lines.push('', `${repeated} taps were repeated, because the browser made no click of the first. On a busy computer that happens; on an idle one look into it.`);

  const all = journeys.flatMap(j => j.checks.map(c => ({ ...c, journey: j.name })));
  const section = (title, rows) => { if (rows.length) lines.push('', `## ${title}`, '', ...rows); };
  const table = (status, header, value) => {
    const rows = all.filter(c => c.status === status);
    return rows.length
      ? [`| Journey | Check | ${header} |`, '|---|---|---|', ...rows.map(c => `| ${c.journey} | ${cell(c.label)} | ${cell(value(c))} |`)]
      : [];
  };
  section('Failures', table('fail', 'Seen', c => c.detail));
  const stopped = isWanted => journeys.filter(j => j.error && isWanted(j))
    .flatMap(j => [`### ${j.name}`, '', '```', j.error, '```']);
  section('Stopped early', stopped(j => !j.pageNotLoaded && !j.browserFailed));
  section('Page could not be loaded: run these again. net-log-1.json and so on tell what the browser tried', stopped(j => j.pageNotLoaded));
  section('The browser crashed or gave no page: run these again', stopped(j => j.browserFailed));
  section('Not checked', table('not checked', 'Why', c => c.because));
  section('Unexpected passes: remove these from uat/known-failures.mjs', table('unexpected pass', 'Listed because', c => c.reason));
  section('Known failures', table('known failure', 'Reason / seen', c => `${c.reason}. Seen: ${c.detail}`));
  section('Not checked because of a known failure', table('blocked', 'Blocked by', c => c.because));
  const warnings = journeys.flatMap(j => (j.webGlWarnings ?? []).map(({ text, count }) => `| ${j.name} | ${cell(text)} | ${count} |`));
  section('Warnings of WebGL', warnings.length ? ['| Journey | Warning | Times |', '|---|---|---|', ...warnings] : []);
  section('All checks', journeys.flatMap(j => [
    `### ${j.name}`, '',
    ...j.checks.map(c => `- ${c.status}: ${c.label}`),
    ...j.screenshots.map(s => `- [${s}](${s})`), '',
  ]));
  section('This suite does not check', NOT_COVERED.map(n => `- ${n}`));
  return lines.join('\n') + '\n';
}
