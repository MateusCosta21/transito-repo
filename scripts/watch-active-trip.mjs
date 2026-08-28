#!/usr/bin/env node
/**
 * Watches the active trip from outside the phone.
 *
 * The point of the exercise is proving that capture survives the app losing the screen,
 * so nothing here talks to the device: it polls the API the phone uploads to and reports
 * whether accepted points keep arriving. Run it, then leave the phone alone.
 */

const DEFAULT_API = 'https://diario-estrada.187-77-247-211.sslip.io/api/v1';
const apiUrl = (process.env.API_URL ?? process.argv[2] ?? DEFAULT_API).replace(/\/+$/, '');
const intervalMs = Number(process.env.INTERVAL_MS ?? 15_000);
const stallMs = Number(process.env.STALL_MS ?? 90_000);

const clock = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'medium' });
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const time = (value) => clock.format(value);
const km = (meters) => `${number.format(meters / 1000)} km`;
const ago = (iso) => {
  // A phone whose clock runs ahead would otherwise report a negative age.
  const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (seconds < 90) return `${seconds}s`;
  if (seconds < 5400) return `${Math.round(seconds / 60)}min`;
  return `${number.format(seconds / 3600)}h`;
};
const pad = (value, width) => String(value).padStart(width);

let previous = null;
let firstSeen = null;
// Kept outside `previous`, which is cleared when the trip ends, so the closing
// summary still knows how much arrived while we watched.
let lastSeenPoints = null;
let stalled = false;
let polls = 0;
let failures = 0;

function line(parts) {
  process.stdout.write(`${parts.join('  ')}\n`);
}

async function readActiveTrip() {
  const response = await fetch(`${apiUrl}/trips/active`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 204) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function poll() {
  polls += 1;
  const at = time(Date.now());
  let trip;
  try {
    trip = await readActiveTrip();
    failures = 0;
  } catch (error) {
    failures += 1;
    line([at, `⚠  a API não respondeu (${error.message}) — tentativa ${failures}`]);
    return;
  }

  if (!trip) {
    line([at, previous ? '■  a viagem foi encerrada ou cancelada' : '·  nenhuma viagem ativa']);
    previous = null;
    return;
  }

  const points = trip.acceptedPoints.length;
  const last = trip.acceptedPoints.at(-1)?.recordedAt ?? trip.startedAt;
  const restarted = previous?.tripId !== trip.tripId;
  if (restarted) {
    previous = null;
    firstSeen = { points, at: Date.now() };
    lastSeenPoints = points;
    line([
      at,
      `▶  acompanhando a viagem ${trip.tripId.slice(0, 8)} iniciada ${time(Date.parse(trip.startedAt))}`,
    ]);
  }

  const gained = previous ? points - previous.points : 0;
  const silentMs = Date.now() - Date.parse(last);
  // The first reading only shows what was already stored, so it cannot tell whether
  // capture is alive; only silence observed across readings is evidence of a stall.
  const nowStalled = Boolean(previous) && silentMs > stallMs;
  let verdict;
  if (!previous) verdict = '·  primeira leitura, aguardando o próximo ponto';
  else if (gained > 0) verdict = '✓  pontos subindo';
  else if (nowStalled && !stalled) verdict = '✗  a captura parou de enviar';
  else if (nowStalled) verdict = '✗  sem ponto novo — captura parada?';
  else verdict = '·  aguardando o próximo ponto';
  stalled = nowStalled;

  line([
    at,
    `${pad(points, 4)} ${points === 1 ? 'ponto ' : 'pontos'}`,
    gained > 0 ? `+${pad(gained, 2)}` : '   ',
    pad(km(trip.metrics.distanceMeters), 10),
    `último há ${pad(ago(last), 5)}`,
    verdict,
  ]);
  previous = { tripId: trip.tripId, points };
  lastSeenPoints = points;
}

process.on('SIGINT', () => {
  const gained = firstSeen && lastSeenPoints !== null ? lastSeenPoints - firstSeen.points : 0;
  process.stdout.write('\n');
  if (firstSeen) {
    const minutes = (Date.now() - firstSeen.at) / 60_000;
    line([
      '',
      `${gained} ${gained === 1 ? 'ponto aceito' : 'pontos aceitos'} em ${number.format(minutes)} min de observação.`,
      gained > 0 ? 'A captura estava enviando.' : 'Nenhum ponto novo chegou nesse intervalo.',
    ]);
  } else {
    line([
      '',
      `${polls} ${polls === 1 ? 'consulta' : 'consultas'}, nenhuma viagem ativa observada.`,
    ]);
  }
  process.exit(0);
});

line(['Diário de Estrada · monitor de captura']);
line(['', `servidor   ${apiUrl}`]);
line(['', `intervalo  ${intervalMs / 1000}s · alerta de silêncio após ${stallMs / 1000}s`]);
line(['', 'inicie a viagem, bloqueie a tela e não toque no app — Ctrl+C encerra']);
process.stdout.write('\n');

await poll();
setInterval(() => void poll(), intervalMs);
