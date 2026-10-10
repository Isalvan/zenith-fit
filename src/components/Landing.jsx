import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Trophy } from 'lucide-react';
import { ALLOWED_EMAILS } from '../shared/allowedUsers';
import WeekTicket from './landing/WeekTicket';
import './landing/landing.css';

const SEATS = ALLOWED_EMAILS.length;

const NAV = [
  { href: '#cuaderno', label: 'El cuaderno' },
  { href: '#consecuencias', label: 'Las consecuencias' },
  { href: '#numeros', label: 'Los números' },
  { href: '#trofeos', label: 'Los trofeos' },
];

const WRAP = 'max-w-[1240px] mx-auto px-5 md:px-8';
const SECTION = 'border-t border-line py-16 md:py-28 scroll-mt-16';

/* Bloque que sube al entrar en pantalla (una sola vez) */
const Rise = ({ className = '', delay = 0, children }) => {
  const ref = useRef(null);
  const [shown, setShown] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setShown(true);
        observer.disconnect();
      }
    }, { rootMargin: '0px 0px -12% 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={`lp-rise ${shown ? 'is-in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
};

const Eyebrow = ({ children }) => (
  <p className="lp-mono text-xs uppercase tracking-[0.14em] text-accent">{children}</p>
);

const EnterLink = ({ children = 'Entrar', className = '' }) => (
  <a
    href="#entrar"
    className={`btn-hero inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-xl bg-accent text-black text-base font-semibold transition-transform active:scale-[0.97] ${className}`}
  >
    {children}
    <ArrowRight size={18} aria-hidden="true" />
  </a>
);

/* ─── Cabecera ────────────────────────────────────────────────────────── */
const Header = () => (
  <header className="sticky top-0 z-50 bg-background/85 backdrop-blur-md border-b border-line">
    <div className={`${WRAP} h-14 md:h-16 flex items-center justify-between gap-6`}>
      <a href="#inicio" className="flex items-center gap-2.5 rounded-lg">
        <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-accent/10 p-1.5">
          <img src="/zenithfit-logo.png" alt="" className="w-full h-full object-contain" />
        </span>
        <span className="font-display font-bold tracking-tight text-lg">Zenith Fit</span>
      </a>

      <nav className="hidden lg:flex items-center gap-1" aria-label="Secciones">
        {NAV.map((item) => (
          <a key={item.href} href={item.href} className="px-3 py-2 rounded-lg text-sm font-medium text-ink-2 hover:text-white hover:bg-white/5 transition-colors">
            {item.label}
          </a>
        ))}
      </nav>

      <a href="#entrar" className="inline-flex items-center h-10 px-4 rounded-lg bg-surface-2 hover:bg-surface-3 text-sm font-semibold transition-colors">
        Entrar
      </a>
    </div>
  </header>
);

/* ─── Hero ────────────────────────────────────────────────────────────── */
const Hero = () => (
  <section className="relative overflow-hidden">
    <div className="lp-ruled" aria-hidden="true" />
    <div className={`${WRAP} relative pt-12 md:pt-20 pb-20 md:pb-28 grid lg:grid-cols-12 gap-x-8 gap-y-14 items-start`}>
      <div className="lg:col-span-7">
        <div className="reveal"><Eyebrow>Cuaderno de entreno con consecuencias</Eyebrow></div>
        <h1 className="reveal lp-h1 mt-5">
          Si faltas,<br />pagas<span className="text-accent">.</span>
        </h1>
        <p className="reveal mt-7 max-w-[34rem] text-lg md:text-xl text-ink-2 leading-relaxed">
          Zenith Fit apunta cada serie, vigila tu semana y, si te saltas un entreno, saca dinero de tu hucha y lo mete en otra. Sin sermones y con justificante.
        </p>
        <div className="reveal mt-8 flex flex-wrap items-center gap-3">
          <EnterLink />
          <a href="#consecuencias" className="inline-flex items-center min-h-[52px] px-6 rounded-xl bg-surface-2 hover:bg-surface-3 text-base font-medium transition-colors">
            Ver cómo cobra
          </a>
        </div>
        <p className="reveal mt-5 text-sm text-ink-3">
          App privada: entran {SEATS} cuentas y ninguna más.
        </p>
      </div>

      <div className="lg:col-span-5 lg:pt-6">
        <WeekTicket />
      </div>
    </div>
  </section>
);

/* ─── El cuaderno ─────────────────────────────────────────────────────── */
const LOG_SETS = [
  { n: 1, last: '80 × 8', kg: '80', reps: '8', rpe: '8' },
  { n: 2, last: '80 × 7', kg: '80', reps: '8', rpe: '8,5' },
  { n: 3, last: '80 × 6', kg: '82,5', reps: '6', rpe: '9,5', record: true },
];

const LOG_NOTES = [
  { term: 'Último o récord', text: 'Cada serie te enseña lo que hiciste la última vez o lo máximo que has hecho nunca. Un toque cambia de una referencia a la otra.' },
  { term: 'RPE o RIR', text: 'Tú eliges la escala de esfuerzo. Las series fáciles también se apuntan; lo que no hacen es contar como efectivas.' },
  { term: 'Dropsets', text: 'Una serie, varias bajadas de peso, todo en la misma fila.' },
  { term: 'Sin cobertura', text: 'Funciona sin conexión y sincroniza cuando sales del sótano.' },
];

const Cell = ({ children, strong }) => (
  <span className={`num h-10 rounded-lg flex items-center justify-center text-sm ${strong ? 'bg-surface-3 text-white font-semibold' : 'bg-surface-2 text-ink-2'}`}>
    {children}
  </span>
);

const LogMock = () => (
  <div
    className="card-hero rounded-2xl p-4 md:p-6"
    role="img"
    aria-label="Ejemplo del registro: press banca, tres series. La tercera, 82,5 kilos por 6 repeticiones, es récord."
  >
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-sm text-ink-2">Empuje · ejercicio 1 de 5</p>
        <p className="text-2xl font-display font-bold tracking-tight mt-0.5">Press banca</p>
      </div>
      <span className="flex-shrink-0 px-3 h-8 rounded-full bg-surface-2 text-xs font-medium text-ink-2 flex items-center">Último</span>
    </div>

    <div className="mt-5 grid grid-cols-[1.5rem_1fr_1fr_1fr_1fr] gap-2 items-center text-xs text-ink-3">
      <span />
      <span className="text-center">Último</span>
      <span className="text-center">kg</span>
      <span className="text-center">Reps</span>
      <span className="text-center">RPE</span>
    </div>

    <div className="mt-2 space-y-2">
      {LOG_SETS.map((set) => (
        <div key={set.n} className="grid grid-cols-[1.5rem_1fr_1fr_1fr_1fr] gap-2 items-center">
          <span className={`num text-sm ${set.record ? 'text-accent font-semibold' : 'text-ink-3'}`}>{set.n}</span>
          <span className="num text-sm text-ink-3 text-center">{set.last}</span>
          <Cell strong>{set.kg}</Cell>
          <Cell strong>{set.reps}</Cell>
          <Cell>{set.rpe}</Cell>
        </div>
      ))}
    </div>

    <div className="mt-4 flex items-center gap-3 rounded-xl bg-accent/10 px-4 py-3">
      <Trophy size={18} className="text-accent flex-shrink-0" />
      <p className="text-sm">
        <span className="font-semibold text-accent">Récord.</span>{' '}
        <span className="text-ink-2">82,5 kg × 6. El anterior te duró tres semanas.</span>
      </p>
    </div>
  </div>
);

const Logbook = () => (
  <section id="cuaderno" className={SECTION}>
    <div className={`${WRAP} grid lg:grid-cols-12 gap-x-8 gap-y-12 items-center`}>
      <Rise className="lg:col-span-6">
        <Eyebrow>El cuaderno</Eyebrow>
        <h2 className="lp-h2 mt-4">Apuntar es rápido. Engañarse, no tanto.</h2>
        <p className="mt-5 max-w-[32rem] text-lg text-ink-2 leading-relaxed">
          El registro está hecho para usarlo entre series, con una mano y sin pensar. Lo que hiciste la última vez ya está delante; tú solo decides si hoy lo superas.
        </p>
        <dl className="mt-8 border-t border-line">
          {LOG_NOTES.map((note) => (
            <div key={note.term} className="grid sm:grid-cols-[9.5rem_1fr] gap-x-6 gap-y-1 py-4 border-b border-line">
              <dt className="font-semibold">{note.term}</dt>
              <dd className="text-ink-2 leading-relaxed">{note.text}</dd>
            </div>
          ))}
        </dl>
      </Rise>

      <Rise className="lg:col-span-5 lg:col-start-8" delay={120}>
        <LogMock />
      </Rise>
    </div>
  </section>
);

/* ─── Las consecuencias ───────────────────────────────────────────────── */
const TIMELINE = [
  {
    when: 'Lunes',
    title: 'El plan dice Pierna',
    text: 'Tu semana tiene rutinas con día asignado. La de hoy te espera al abrir la app, encima de un botón que pone «Empezar».',
  },
  {
    when: 'Martes, 23:59',
    title: 'Se acaba el plazo',
    text: 'Tienes hasta el final del día siguiente para registrar el entreno. Hora de Madrid, con su cambio de hora y todo.',
  },
  {
    when: 'Miércoles',
    title: 'Llega el cargo',
    text: 'Diez euros salen de tu hucha de diario y entran en la de castigo, en Flowt. Una vez: aunque el cobrador pase tres veces, cobra una.',
    fine: true,
  },
];

const CLAUSES = [
  {
    name: 'Semana flexible',
    text: 'Un entreno en día de descanso salda uno pendiente de la misma semana. Mientras las cuentas todavía puedan salir, nadie cobra.',
  },
  {
    name: 'Proteger un día',
    text: 'Enfermedad, vacaciones o un motivo personal. Marcas el día y deja de contar. Si ya te habían multado, el dinero vuelve.',
  },
  {
    name: 'La racha',
    text: 'Suma días entrenados mientras cumplas tu meta semanal. Un día protegido baja la meta de esa semana en vez de romperla.',
  },
];

const Consequences = () => (
  <section id="consecuencias" className={SECTION}>
    <div className={WRAP}>
      <Rise className="max-w-[46rem]">
        <Eyebrow>Las consecuencias</Eyebrow>
        <h2 className="lp-h2 mt-4">Tu plan tiene letra pequeña.</h2>
        <p className="mt-5 text-lg text-ink-2 leading-relaxed">
          Así pasa un entreno de «ya iré mañana» a un movimiento en tu cuenta. Tres momentos, ninguna sorpresa.
        </p>
      </Rise>

      <ol className="mt-12 grid md:grid-cols-3 gap-x-8 gap-y-10">
        {TIMELINE.map((step, index) => (
          <li key={step.when}>
            <Rise delay={index * 110}>
              <div className="flex items-center gap-3">
                <span className={`w-3 h-3 rounded-full flex-shrink-0 ${step.fine ? 'bg-red-400' : 'bg-accent'}`} aria-hidden="true" />
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
              </div>
              <p className={`lp-mono mt-4 text-xs uppercase tracking-[0.14em] ${step.fine ? 'text-red-400' : 'text-ink-2'}`}>{step.when}</p>
              <h3 className="mt-2 text-2xl font-display font-bold tracking-tight">{step.title}</h3>
              <p className="mt-2 text-ink-2 leading-relaxed">{step.text}</p>
            </Rise>
          </li>
        ))}
      </ol>

      <Rise className="mt-14 md:mt-20">
        <h3 className="lp-mono text-xs uppercase tracking-[0.14em] text-ink-2">La letra pequeña, en grande</h3>
        <ol className="mt-5 grid md:grid-cols-3 gap-x-8 border-t border-line">
          {CLAUSES.map((clause, index) => (
            <li key={clause.name} className="py-5 border-b border-line md:border-b-0">
              <p className="lp-mono text-sm text-ink-3">§ {index + 1}</p>
              <p className="mt-2 text-xl font-display font-bold tracking-tight">{clause.name}</p>
              <p className="mt-2 text-ink-2 leading-relaxed">{clause.text}</p>
            </li>
          ))}
        </ol>
      </Rise>
    </div>
  </section>
);

/* ─── Los números ─────────────────────────────────────────────────────── */
const VOLUME = [5400, 6100, 5800, 6900, 6400, 7300, 7000, 8150];
const VOLUME_MAX = Math.max(...VOLUME);

const MUSCLES = [
  { name: 'Pierna', share: 31 },
  { name: 'Espalda', share: 26 },
  { name: 'Pecho', share: 21 },
  { name: 'Hombro', share: 13 },
  { name: 'Brazo', share: 9 },
];

const Tile = ({ label, hint, className = '', children }) => (
  <div className={`bg-surface border border-line rounded-2xl p-5 ${className}`}>
    <div className="flex items-baseline justify-between gap-3">
      <p className="text-sm text-ink-2">{label}</p>
      {hint && <p className="text-xs text-ink-3 text-right">{hint}</p>}
    </div>
    {children}
  </div>
);

const Numbers = () => (
  <section id="numeros" className={SECTION}>
    <div className={`${WRAP} grid lg:grid-cols-12 gap-x-8 gap-y-12 items-start`}>
      <Rise className="lg:col-span-5 lg:sticky lg:top-28">
        <Eyebrow>Los números</Eyebrow>
        <h2 className="lp-h2 mt-4">Solo cuentan las series que cuestan.</h2>
        <p className="mt-5 max-w-[30rem] text-lg text-ink-2 leading-relaxed">
          Una serie efectiva es la que haces a esfuerzo 8 o más. El resto es calentamiento con buena prensa, y Zenith Fit lo sabe.
        </p>
        <p className="mt-4 max-w-[30rem] text-ink-2 leading-relaxed">
          También lleva tus récords por ejercicio, tu peso corporal y un mapa de qué músculos trabajas y cuáles haces como que no existen.
        </p>
      </Rise>

      <Rise className="lg:col-span-7" delay={120}>
        <div className="grid grid-cols-2 gap-3 md:gap-5">
          <Tile label="Series efectivas" hint="Esta semana, esfuerzo 8+">
            <p className="num text-5xl md:text-6xl font-bold mt-3 leading-none">34</p>
          </Tile>
          <Tile label="Consistencia" hint="De tu meta semanal">
            <p className="num text-5xl md:text-6xl font-bold mt-3 leading-none">80<span className="text-ink-3">%</span></p>
          </Tile>

          <Tile label="Volumen por sesión" hint="kg totales" className="col-span-2">
            <div className="mt-5 h-36 flex items-end gap-2 md:gap-3" role="img" aria-label="Gráfico de ejemplo: el volumen por sesión sube de 5.400 a 8.150 kilos en ocho sesiones.">
              {VOLUME.map((kg, index) => (
                <div
                  key={index}
                  className={`lp-col flex-1 rounded-t-md ${index === VOLUME.length - 1 ? 'bg-accent' : 'bg-surface-3'}`}
                  style={{ height: `${(kg / VOLUME_MAX) * 100}%`, '--i': index }}
                />
              ))}
            </div>
            <p className="mt-3 text-sm text-ink-2">
              Última sesión: <span className="num text-white font-semibold">8.150 kg</span>. La mejor hasta la fecha.
            </p>
          </Tile>

          <Tile label="Equilibrio muscular" hint="Volumen, últimos 30 días" className="col-span-2">
            <ul className="mt-4 space-y-2.5">
              {MUSCLES.map((muscle, index) => (
                <li key={muscle.name} className="grid grid-cols-[4.5rem_1fr_2.5rem] items-center gap-3 text-sm">
                  <span className="text-ink-2">{muscle.name}</span>
                  <span className="h-2 rounded-full bg-surface-2 overflow-hidden">
                    <span className="lp-fill block h-full rounded-full bg-accent" style={{ width: `${(muscle.share / MUSCLES[0].share) * 100}%`, '--i': index }} />
                  </span>
                  <span className="num text-right text-ink-2">{muscle.share}%</span>
                </li>
              ))}
            </ul>
          </Tile>
        </div>
        <p className="lp-mono mt-4 text-[0.6875rem] text-ink-3">Datos de ejemplo. Los tuyos, al entrar.</p>
      </Rise>
    </div>
  </section>
);

/* ─── Los trofeos ─────────────────────────────────────────────────────── */
// Mismos nombres y escalones que la sala de trofeos de la app (AchievementsView)
const TROPHIES = [
  { name: 'Legión Zenith', measure: 'Sesiones completadas', tiers: ['1', '10', '50', '100', '500'] },
  { name: 'Leviatán del Volumen', measure: 'Kilos movidos en una sesión', tiers: ['2.500', '5.000', '10.000', '20.000'] },
  { name: 'Rompe-Límites', measure: 'Récords personales superados', tiers: ['1', '10', '50', '100', '250'] },
  { name: 'Fuego Semanal', measure: 'Semanas seguidas entrenando', tiers: ['4', '12', '24', '52'] },
  { name: 'Titán del Hierro', measure: 'Peso máximo levantado, en kg', tiers: ['40', '80', '120', '160', '200'] },
  { name: 'Forja de Hierro', measure: 'Series completadas en total', tiers: ['100', '500', '1.000', '2.500', '5.000'] },
];

const RANKS = ['Iniciado', 'Veterano', 'Élite', 'Leyenda'];

const Trophies = () => (
  <section id="trofeos" className={SECTION}>
    <div className={WRAP}>
      <Rise className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
        <div className="max-w-[40rem]">
          <Eyebrow>Los trofeos</Eyebrow>
          <h2 className="lp-h2 mt-4">Seis trofeos. Ninguno por participar.</h2>
        </div>
        <p className="lp-mono text-xs text-ink-2">
          {RANKS.map((rank, index) => (
            <span key={rank}>
              {index > 0 && <span className="text-ink-3"> → </span>}
              <span className={index === RANKS.length - 1 ? 'text-accent' : ''}>{rank}</span>
            </span>
          ))}
        </p>
      </Rise>

      <Rise className="mt-10">
        <ul className="border-t border-line">
          {TROPHIES.map((trophy) => (
            <li key={trophy.name} className="grid md:grid-cols-12 gap-x-8 gap-y-2 py-5 border-b border-line items-baseline">
              <p className="md:col-span-4 text-xl md:text-2xl font-display font-bold tracking-tight">{trophy.name}</p>
              <p className="md:col-span-4 text-ink-2">{trophy.measure}</p>
              <p className="md:col-span-4 lp-mono text-sm md:text-right">
                {trophy.tiers.map((tier, index) => (
                  <span key={tier}>
                    {index > 0 && <span className="text-ink-3"> · </span>}
                    <span className={index === trophy.tiers.length - 1 ? 'text-accent' : 'text-ink-2'}>{tier}</span>
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ul>
      </Rise>
    </div>
  </section>
);

/* ─── El asistente ────────────────────────────────────────────────────── */
const EXTRAS = [
  'Informes en Markdown o JSON',
  'Se instala como una app',
  'Fuerza y cardio',
  'Rutinas con día asignado',
];

const Assistant = () => (
  <section className={SECTION}>
    <div className={`${WRAP} grid lg:grid-cols-12 gap-x-8 gap-y-12 items-center`}>
      <Rise className="lg:col-span-5 order-2 lg:order-1">
        <div className="space-y-3 rounded-2xl border border-line p-4 md:p-6" role="img" aria-label="Ejemplo de conversación: le preguntas a tu asistente cuánto has subido en sentadilla y responde con tus datos de Zenith Fit.">
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-surface-3 px-4 py-3">
            ¿Cuánto he subido en sentadilla desde enero?
          </p>
          <div className="w-fit max-w-[92%] rounded-2xl rounded-bl-md bg-surface border border-line px-4 py-3">
            <p className="lp-mono text-[0.6875rem] text-accent">zenith-fit · get_fitness_history</p>
            <p className="mt-2 text-ink-2 leading-relaxed">
              De <span className="num text-white">90 kg × 5</span> a <span className="num text-white">112,5 kg × 5</span>. Son 22,5 kg en nueve meses, y marzo no lo pisaste.
            </p>
          </div>
        </div>
      </Rise>

      <Rise className="lg:col-span-6 lg:col-start-7 order-1 lg:order-2" delay={120}>
        <Eyebrow>El asistente</Eyebrow>
        <h2 className="lp-h2 mt-4">Tu entreno también contesta.</h2>
        <p className="mt-5 max-w-[32rem] text-lg text-ink-2 leading-relaxed">
          Zenith Fit habla MCP: conectas ChatGPT o Claude con tu cuenta y le preguntas a tus propios datos. Puede leer tu historial, tu peso y tus rutinas, y dejarte una rutina nueva montada si se lo pides.
        </p>
        <ul className="mt-7 flex flex-wrap gap-2">
          {EXTRAS.map((extra) => (
            <li key={extra} className="px-3.5 h-9 rounded-full bg-surface border border-line text-sm text-ink-2 flex items-center">{extra}</li>
          ))}
        </ul>
      </Rise>
    </div>
  </section>
);

/* ─── Aforo ───────────────────────────────────────────────────────────── */
const Capacity = () => (
  <section id="aforo" className={SECTION}>
    <div className={`${WRAP} grid lg:grid-cols-12 gap-x-8 gap-y-8 items-center`}>
      <Rise className="lg:col-span-5">
        <p className="num font-bold leading-[0.8] tracking-[-0.06em] text-[clamp(7.5rem,30vw,17rem)]" aria-hidden="true">
          {SEATS}<span className="text-ink-3">/{SEATS}</span>
        </p>
      </Rise>
      <Rise className="lg:col-span-6 lg:col-start-7" delay={120}>
        <Eyebrow>Aforo</Eyebrow>
        <h2 className="lp-h2 mt-4">Aforo completo.</h2>
        <p className="mt-5 max-w-[32rem] text-lg text-ink-2 leading-relaxed">
          Zenith Fit es una app privada. Entran {SEATS} cuentas de Google verificadas y ninguna más: no hay registro, ni lista de espera, ni plan Pro. Si una de ellas es la tuya, ya sabes dónde está la puerta.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <EnterLink />
          <p className="text-sm text-ink-3">Si no lo es, mirar sigue siendo gratis.</p>
        </div>
      </Rise>
    </div>
  </section>
);

const Footer = () => (
  <footer className="border-t border-line">
    <div className={`${WRAP} py-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm text-ink-3`}>
      <p>
        <span className="font-display font-bold text-white">Zenith Fit</span> · Hecha para entrenar, no para enseñarla.
      </p>
      <p>
        Parte de <a href="https://aether-hub-1234.web.app" className="lp-link text-ink-2">Aether Hub</a>
      </p>
    </div>
  </footer>
);

const Landing = () => (
  <div id="inicio" className="min-h-screen bg-background text-white font-sans selection:bg-accent/30 overflow-x-clip">
    <Header />
    <main>
      <Hero />
      <Logbook />
      <Consequences />
      <Numbers />
      <Trophies />
      <Assistant />
      <Capacity />
    </main>
    <Footer />
  </div>
);

export default Landing;
