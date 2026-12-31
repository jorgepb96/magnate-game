// Cuánto dura cada evento en la tele (ms). El móvil espera lo mismo para no destripar
// la tirada, y el servidor lo suma a las cuentas atrás.
export const eventMs = (ev) => {
  switch (ev.type) {
    case 'dice': return 1900;
    case 'move': return ev.mode === 'jail' ? 2300 : 350 + Math.min(Math.abs(ev.steps), 40) * (Math.abs(ev.steps) > 12 ? 90 : 170);
    case 'money': return ev.tag === 'salary' ? 1100 : 750;
    case 'buy': return 700;
    case 'build': return ev.level === 5 && !ev.down ? 1300 : 650;
    case 'turn': return 850;
    case 'complete': return 2400;
    case 'card': return 900;
    case 'free': case 'note': return 600;
    case 'auction': return 500;
    case 'auction_end': return 1300;
    case 'trade': return 1800;
    case 'bankrupt': return 2200;
    default: return 0;
  }
};
export const totalMs = (events) => events.reduce((t, e) => t + eventMs(e), 0);
