// Сыксутки: 240 часов в одних настоящих сутках по Москве (1 сыкчас = 6 минут). Файл общий для сервера и сайта
(function (root) {
  const PHASES = [
    { from: 0, to: 60, name: 'Ночь', icon: '🌑' },
    { from: 60, to: 90, name: 'Триан', icon: '👁️' },
    { from: 90, to: 180, name: 'День', icon: '☀️' },
    { from: 180, to: 210, name: 'Триан', icon: '👁️' },
    { from: 210, to: 240, name: 'Ночь', icon: '🌑' }
  ];
  function now(date = new Date()) {
    const msk = new Date(date.getTime() + 3 * 3600e3);
    const sec = msk.getUTCHours() * 3600 + msk.getUTCMinutes() * 60 + msk.getUTCSeconds();
    const hour = sec / 360;
    const phase = PHASES.find((p) => hour < p.to);
    return { hour, phase, day: msk.toISOString().slice(0, 10), left: Math.ceil((phase.to - hour) * 360) };
  }
  const api = { PHASES, now };
  if (typeof module !== 'undefined') module.exports = api; else root.Clock = api;
})(this);
