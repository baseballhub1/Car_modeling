const panel = document.querySelector('#settings-panel');
const layout = document.querySelector('.layout');
const tabs = [...document.querySelectorAll('[role=tab]')];
const panelToggles = [...document.querySelectorAll('[data-panel-toggle]')];
const fullscreenControls = [...document.querySelectorAll('[data-fullscreen]')];
const guide = document.querySelector('#control-guide');
const notice = document.querySelector('#action-status');
const showroom = document.querySelector('#showroom');
let toastTimer;

function setPanel(expanded, focusToggle = false) {
  layout.classList.toggle('panel-closed', !expanded);
  panel.inert = !expanded;
  panelToggles.forEach(button => button.setAttribute('aria-expanded', String(expanded)));
  const stageToggle = document.querySelector('.stage-toggle');
  stageToggle.hidden = expanded;
  if (focusToggle) (expanded ? panel.querySelector('[data-panel-toggle]') : stageToggle).focus();
}

function activate(tab) {
  for (const item of tabs) {
    const current = item === tab;
    item.setAttribute('aria-selected', String(current));
    item.tabIndex = current ? 0 : -1;
    document.getElementById(item.getAttribute('aria-controls')).hidden = !current;
  }
  setPanel(true);
}

for (const tab of tabs) {
  tab.addEventListener('click', () => activate(tab));
  tab.addEventListener('keydown', event => {
    const index = tabs.indexOf(tab);
    const destination = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    activate(tabs[destination]);
    tabs[destination].focus();
  });
}

for (const button of panelToggles) {
  button.addEventListener('click', () => setPanel(layout.classList.contains('panel-closed'), true));
}

function updateFullscreen() {
  const enabled = Boolean(document.fullscreenElement);
  for (const button of fullscreenControls) {
    button.setAttribute('aria-pressed', String(enabled));
    button.querySelector('span').textContent = enabled ? '전체 화면 종료' : '전체 화면';
  }
}
if (document.fullscreenEnabled && showroom.requestFullscreen) {
  for (const button of fullscreenControls) {
    button.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await showroom.requestFullscreen();
      } catch {
        announce('이 브라우저에서는 전체 화면을 열 수 없습니다.');
      }
    });
  }
  document.addEventListener('fullscreenchange', updateFullscreen);
} else {
  fullscreenControls.forEach(button => { button.hidden = true; });
}

export function announce(text) {
  clearTimeout(toastTimer);
  notice.hidden = !text;
  notice.textContent = text;
  if (text) toastTimer = setTimeout(() => { notice.hidden = true; }, 4600);
}

export function showGuide() {
  try {
    if (localStorage.getItem('g80-guide-dismissed')) return;
  } catch {}
  guide.hidden = false;
}
document.querySelector('#dismiss-guide').addEventListener('click', () => {
  guide.hidden = true;
  try { localStorage.setItem('g80-guide-dismissed', '1'); } catch {}
  document.querySelector('#scene canvas')?.focus();
});

